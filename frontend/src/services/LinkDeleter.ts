import {deleteExactLink, LinkDeletionIdentity} from '../utils/linkDeletion';

export type LinkDeletionInfo = LinkDeletionIdentity;

export class LinkDeleter {
    public deleteLink(mapText: string, linkInfo: LinkDeletionInfo): string {
        return deleteExactLink(mapText, linkInfo);
    }
}
